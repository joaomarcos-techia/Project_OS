"""Entrada do supervisor. Executar com um Python confiável e -I -S."""
import os
from pathlib import Path
import subprocess
import sys


def node_environment():
    if os.name != "nt":
        return {}
    # A API criptográfica do Windows precisa do diretório real do sistema.
    # Consultar o sistema evita confiar no valor informado pelo chamador.
    import ctypes

    buffer = ctypes.create_unicode_buffer(32768)
    length = ctypes.windll.kernel32.GetSystemWindowsDirectoryW(buffer, len(buffer))
    if not 0 < length < len(buffer):
        sys.exit("Diretório do sistema indisponível.")
    if "SYSTEMROOT" in os.environ and Path(os.environ["SYSTEMROOT"]) != Path(buffer.value):
        sys.exit("Diretório do sistema divergente.")
    return {"SystemRoot": buffer.value}


def main():
    if not sys.flags.isolated or not sys.flags.no_site:
        sys.exit("Inicialização do pré-voo recusada.")
    allowed = {"SYSTEMROOT"} if os.name == "nt" else set()
    if os.name != "nt" and os.environ.get("LC_CTYPE") == "C.UTF-8":
        allowed.add("LC_CTYPE")  # Locale inicializado pelo próprio Python em POSIX.
    if any(name.upper() not in allowed for name in os.environ):
        sys.exit("Ambiente herdado recusado antes de iniciar Node.")
    if len(sys.argv) != 4 or not Path(sys.argv[1]).is_absolute():
        sys.exit("Informe o binário Node confiável, a execução e a porta.")
    # O caminho absoluto vem do supervisor. Nada do manifesto seleciona o executável.
    validator = Path(__file__).with_suffix(".mjs")
    return subprocess.run(
        [sys.argv[1], "--disable-warning=ExperimentalWarning", str(validator), *sys.argv[2:]],
        env=node_environment(),
        check=False,
    ).returncode


if __name__ == "__main__":
    sys.exit(main())
