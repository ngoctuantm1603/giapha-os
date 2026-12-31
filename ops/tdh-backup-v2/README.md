# TDH Backup V2 — Gia Pha OS adapter

This optional adapter is specific to the TDH self-hosted deployment. Do not run it on another installation without adapting the paths. It reuses the existing V2 encrypt/upload/verify functions and captures only Gia Pha OS, never staging or other applications. The capture includes PG dump, globals, Supabase config/storage, Git bundle and independent source-tree archive (also works with shallow clones), web env, image ID, checksums, counts and data digests. A separate network-less DB must restore matching counts and digests; the temporary container and plaintext working directory are removed. Change detection fingerprints logical data, config/storage contents and source/image identity; unchanged snapshots reuse a verified local and remote encrypted archive. No private keys are used or stored.

Install the two scripts alongside V2's existing backup modules; apply the small controller and policy patches only against their matching versions. The controller recognizes successful publication/unchanged markers, verifies the encrypted local/offsite archive, and reports the Gia Pha OS project. Preserve the existing dedicated nightly backup and its timer; no other project is modified. The new V2 archives are change-only and protected from automated retention until independent recovery is accepted. Keep pre-release full snapshots separately.

Run the adapter directly for scoped verification, not the entire global controller:
```sh
python3 /opt/tdh-backup-v2/giapha-backup-on-change.py
```

A successful marker is required before enabling the controller entry. The existing V2 recipient certificate and private Drive connection must already be configured. A failed restore, checksum, upload, remote hash or baseline check fails closed. Do not disclose the private source payload or credentials. For independent recovery use the existing offline recipient private key and V2 recovery procedure.
