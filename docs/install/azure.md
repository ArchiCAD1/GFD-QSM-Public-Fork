# GFD QSM on Azure: evaluation status

There is no published GFD QSM image, Azure deployment, or certified hosted configuration. The upstream image is not a substitute. Evaluate an exact checkout locally first; see the [developer guide](../../DEVELOPING.md).

Any private Azure experiment should build its own image from the pinned GFD QSM source, isolate its database and storage from other applications, and use synthetic projects. Review secrets, access, network isolation, backups, rollback, and signing before opening it to additional users. Do not use an upstream tag as the application image or copy someone else's release credentials.

See the [deployment notes](../DEPLOYMENT_CLOUD.md) and [evaluation support](../../SUPPORT.md).
