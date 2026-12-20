# GFD QSM – Hilfe bei Installation und Start

[English](INSTALL_TROUBLESHOOTING.md) · [Русский](INSTALL_TROUBLESHOOTING.ru.md)

GFD QSM wird zur Evaluierung aus dem Quellcode gebaut. Es gibt derzeit kein veröffentlichtes Installationsprogramm, Python-Paket oder Container-Image für GFD QSM. Veröffentlichungen des Ursprungsprojekts sind keine GFD-QSM-Builds.

- Prüfen Sie bei einem Build- oder Startproblem den Git-Commit, das Betriebssystem und die Architektur. Anwendung und Backend müssen aus derselben Quellversion gebaut worden sein.
- Bleibt der Startbildschirm stehen, prüfen Sie die lokalen Protokolle des Launchers und Backends. Notieren Sie den letzten Startschritt. Löschen oder verschieben Sie keine bestehenden Projektdaten.
- Fehlt ein Kommando, aktivieren Sie die virtuelle Python-Umgebung und prüfen Sie die [Backend-Anleitung](../backend/README.md).
- Umgehen Sie keine Systemwarnungen für ein unbekanntes oder nicht geprüftes Paket.

Siehe [Desktop-Build](../desktop/README.md), [Entwicklungsanleitung](../DEVELOPING.md) und [GFD-QSM-Support](../SUPPORT.md). Prüfen Sie Protokolle vor der Weitergabe auf sensible Angaben.
