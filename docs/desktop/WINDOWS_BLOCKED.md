# GFD QSM desktop evaluation: Windows blocked a build

GFD QSM has no published Windows installer. If Windows blocks an installer advertised as GFD QSM, do not run it or disable SmartScreen, Smart App Control, or antivirus to continue. Verify the artifact's source commit and provenance with the person who built it. A matching hash is not proof that an unknown publisher is trusted.

For an intended local diagnostic build, note the exact warning and compare it against the expected signing state of that build. If your organization's device policy rejects it, use the separate approved development environment instead. See [desktop build](../../desktop/README.md), [troubleshooting](../INSTALL_TROUBLESHOOTING.md), and [evaluation support](../../SUPPORT.md).
