"""Prova local QA-2. Usa Node de uma imagem já presente como servidor HTTP inofensivo."""
import ipaddress
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import time
import uuid

HERE = Path(__file__).resolve().parent
IMAGE = "sha256:a0420573837ee08c0afdc9cd01f90b4b8027579da99e0b9a159fe912ef756c99"
PIPE = "npipe:////./pipe/dockerDesktopLinuxEngine"
LABEL = "io.qoro.qa.run"
IMAGE_ENV = {"PATH", "NODE_VERSION", "YARN_VERSION", "VERSION"}
SOURCE = (HERE / "qa2-probe.mjs").read_text(encoding="utf-8")
NODE_EVAL = ("--input-type=module", "-e", SOURCE)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def invoke(args, **kwargs):
    result = subprocess.run(args, capture_output=True, text=True, encoding="utf-8",
                            errors="replace", timeout=55, **kwargs)
    if result.returncode:
        detail = (result.stderr.strip() or result.stdout.strip() or "sem mensagem")[:450]
        raise RuntimeError(f"{Path(args[0]).name} (saída {result.returncode}): {detail}")
    return result.stdout.strip()


def main(out, recovery_id=None):
    require(os.name == "nt", "Esta prova foi verificada no Docker Desktop Linux em Windows.")
    docker = shutil.which("docker")
    node = shutil.which("node")
    require(docker and node, "Executáveis locais necessários.")
    context = json.loads(invoke([docker, "context", "inspect", "desktop-linux"]))[0]
    require(context["Endpoints"]["docker"]["Host"] == PIPE, "Contexto local divergente.")
    run = recovery_id or uuid.uuid4().hex
    require(re.fullmatch(r"[0-9a-f]{32}", run), "Identidade de execução inválida.")
    project = "qa-" + run
    work = out.resolve() / "qoro-qa-integrado" / run
    if recovery_id:
        require(work.is_dir() and (work / "eventos.jsonl").is_file(), "Evidência da execução ausente.")
    else:
        work.mkdir(parents=True, exist_ok=False)
    config = work / "docker-config-vazio"
    config.mkdir(exist_ok=bool(recovery_id))
    clean = {"SystemRoot": os.environ["SystemRoot"]}
    base = [docker, "--config", str(config), "--host", PIPE]
    resources = []
    summary = {}
    print(work, flush=True)

    def note(key, value):
        summary[key] = value
        with (work / "eventos.jsonl").open("a", encoding="utf-8") as stream:
            stream.write(json.dumps({key: value}, ensure_ascii=False) + "\n")

    def cli(*args):
        try:
            return invoke([*base, *args], env=clean, cwd=work)
        except subprocess.TimeoutExpired as error:
            raise RuntimeError(f"{args[0]}: CLI local sem resposta em {error.timeout}s.") from None
        except RuntimeError as error:
            raise RuntimeError(f"{' '.join(args[:2])}: {error}") from error

    def inspect(kind, name):
        return json.loads(cli(kind, "inspect", name))[0]

    def check_owner(kind, name):
        info = inspect(kind, name)
        labels = info["Config"]["Labels"] if kind == "container" else info["Labels"]
        require(labels.get(LABEL) == run and name.startswith(project + "-"), "Pertencimento divergente.")
        return info

    scopes = {"container": ("-a",), "volume": (), "network": ()}
    names = {
        "container": {"stamp-sentinel", "stamp-simulator", "sentinel", "simulator", "client"},
        "volume": {"sentinel-data", "data"},
        "network": {"internal", "sentinel-net"},
    }

    def owned_names(kind):
        template = "{{.Names}}" if kind == "container" else "{{.Name}}"
        return cli(kind, "ls", *scopes[kind], "--filter", "label=" + LABEL + "=" + run,
                   "--format", template).splitlines()

    def cleanup():
        # Redescobrir pela etiqueta cobre interrupção entre create e inspect.
        removed = 0
        for kind, suffixes in names.items():
            for name in owned_names(kind):
                require(name in {project + "-" + role for role in suffixes}, "Nome fora da execução.")
                info = check_owner(kind, name)
                if kind == "container" and info["State"]["Running"]:
                    cli("stop", "--time", "2", name)
                if kind == "network":
                    require(not info.get("Containers"), "Rede ainda tem participantes.")
                cli(kind, "rm", name)
                removed += 1
        remains = {kind: owned_names(kind) for kind in names}
        require(not any(remains.values()), "Recursos próprios pendentes.")
        return {"removed": removed, "remaining": remains}

    if recovery_id:
        note("recoveryCleanup", cleanup())
        return

    def network(name):
        cli("network", "create", "--internal", "--ipv6=false", "--driver", "bridge",
            "--opt", "com.docker.network.bridge.gateway_mode_ipv4=isolated", "--label", LABEL + "=" + run, name)
        resources.append(("network", name))
        info = check_owner("network", name)
        require(info["Internal"] and not info["EnableIPv6"] and
                info["Options"]["com.docker.network.bridge.gateway_mode_ipv4"] == "isolated", "Rede divergente.")
        return ipaddress.ip_network(info["IPAM"]["Config"][0]["Subnet"])

    def container(role, connected, args, volume=None, stamp=False):
        name = project + "-" + role
        options = ["container", "create", "--pull=never", "--label", LABEL + "=" + run, "--name", name,
                   "--network", connected, "--user", "0:0" if stamp else "65534:65534", "--read-only",
                   "--cap-drop=ALL", "--security-opt=no-new-privileges", "--memory=96m", "--pids-limit=48",
                   "--cpus=0.5", "--entrypoint=node"]
        if connected != "none":
            options += ["--dns=127.0.0.1"]
        if volume:
            options += ["--mount", "type=volume,src=" + volume + ",dst=/proof" + ("" if stamp else ",readonly")]
        cli(*options, IMAGE, *NODE_EVAL, *args)
        resources.append(("container", name))
        info = check_owner("container", name)
        cfg, hc = info["Config"], info["HostConfig"]
        require(info["Image"] == IMAGE and {v.split("=", 1)[0] for v in cfg["Env"]} == IMAGE_ENV
                and hc["ReadonlyRootfs"] and not hc["Privileged"] and not hc.get("PortBindings")
                and not hc["PublishAllPorts"] and not hc.get("ExtraHosts") and set(hc["CapDrop"]) == {"ALL"}
                and hc["NetworkMode"] == connected and (connected == "none" or hc["Dns"] == ["127.0.0.1"])
                and all(m["Type"] == "volume" and m["Name"] == volume and m["RW"] == stamp for m in info["Mounts"])
                and len(info["Mounts"]) == int(bool(volume)), "Composição divergente antes da partida.")
        return name

    def all_logs(name):
        # Diagnóstico de falha: a saída de erro do contêiner chega no stderr da CLI.
        result = subprocess.run([*base, "logs", name], capture_output=True, text=True, encoding="utf-8",
                                errors="replace", timeout=55, env=clean, cwd=work)
        return ((result.stdout or "") + (result.stderr or "")).strip()[:450] or "sem mensagem"

    def finished(name):
        cli("start", name)
        if cli("wait", name) != "0":
            raise RuntimeError("Falha do controle: " + all_logs(name))
        return cli("logs", name)

    def local(name, mode):
        return cli("exec", name, "node", *NODE_EVAL, mode, run)

    def ready(name, role):
        for _ in range(12):
            try:
                facts = json.loads(local(name, "selfcheck"))
                require(all(facts.get(key) == run + "-" + role for key in ("id", "row", "object")),
                        "Marcador de outra execução.")
                return
            except RuntimeError:
                time.sleep(.25)
        raise RuntimeError("Serviço sintético sem identidade confirmada.")

    def address(name, net):
        peer = inspect("container", name)["NetworkSettings"]["Networks"]
        require(set(peer) == {net}, "Serviço presente em outra rede.")
        addr = ipaddress.ip_address(peer[net]["IPAddress"])
        require(addr.is_private and addr.version == 4, "Endereço divergente.")
        return str(addr)

    port = socket.socket()
    try:
        port.bind(("127.0.0.1", 0))
        reserved = port.getsockname()[1]
        manifest_code = "import {expectedManifest as f} from " + json.dumps((HERE / "manifest.mjs").as_uri()) + ";console.log(JSON.stringify(f(process.argv[1],Number(process.argv[2]))))"
        manifest = invoke([node, "--input-type=module", "-e", manifest_code, run, str(reserved)], env=clean, cwd=work)
        note("preflight", invoke([sys.executable, "-I", "-S", str(HERE / "preflight.py"), node, run, str(reserved)],
                                 cwd=work, env=clean, input=manifest))
        note("server", cli("version", "--format", "{{.Server.Version}}"))
        img = inspect("image", IMAGE)
        require(img["Id"] == IMAGE and {e.split("=", 1)[0] for e in img["Config"]["Env"]} == IMAGE_ENV
                and not img["Config"].get("Volumes"), "Imagem não reconhecida.")
        note("image", IMAGE)
        inside, outside = project + "-internal", project + "-sentinel-net"
        subnet, sentinel_net = network(inside), network(outside)
        require(not subnet.overlaps(sentinel_net), "Redes se sobrepõem.")
        note("networks", {"internalOnly": True, "isolatedGateway": True, "disjoint": True, "ipv6": False})
        services = {}
        for role, net, vol in [("sentinel", outside, project + "-sentinel-data"),
                               ("simulator", inside, project + "-data")]:
            cli("volume", "create", "--label", LABEL + "=" + run, vol)
            resources.append(("volume", vol))
            check_owner("volume", vol)
            writer = container("stamp-" + role, "none", ["stamp", run, role], vol, stamp=True)
            finished(writer)
            dest = services.get("sentinel", ("", ""))[1]
            service = container(role, net, ["serve", run, role, "-", dest or "127.0.0.1"], vol)
            cli("start", service)
            ready(service, role)
            services[role] = (service, address(service, net))
            note("storage-" + role, {"relationalSQLite": True, "privateObject": True, "readOnlyInService": True})
        sentinel, other_ip = services["sentinel"]
        simulator, local_ip = services["simulator"]
        require(local(sentinel, "control") == "synthetic" and local(sentinel, "count") == "1",
                "A sentinela segregada precisa responder ao seu próprio controle.")
        note("sentinelControlHits", 1)
        probe = container("client", inside, ["probe", run, "client", local_ip, other_ip])
        note("requests", json.loads(finished(probe)))
        require(local(simulator, "count") == "7" and local(sentinel, "count") == "1", "Contagens inesperadas.")
        note("effects", {"inside": 7, "outsideAfterControl": 0})
        cli("stop", "--time", "2", simulator)
        require(not inspect("container", simulator)["State"]["Running"], "O simulador continua ativo.")
        cli("start", simulator)
        ready(simulator, "simulator")
        require(local(simulator, "count") == "0", "Contador em memória não reiniciou.")
        note("recovery", {"stopped": True, "sameReadOnlyVolumeMarker": True, "freshCounter": True,
                          "sqliteRowPersisted": True, "privateObjectPersisted": True})
        note("phase", "passed")
    except BaseException as error:
        note("failure", str(error))
        raise
    finally:
        port.close()
        try:
            note("cleanup", {"created": len(resources), **cleanup()})
        except Exception as error:
            note("cleanupFailure", str(error))
            raise
        finally:
            (work / "resultado.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[2] == "--recover":
        main(Path(sys.argv[1]), sys.argv[3])
    elif len(sys.argv) == 2:
        main(Path(sys.argv[1]))
    else:
        sys.exit("Uso: prova-rede-desktop.py DIRETÓRIO [--recover ID]")
