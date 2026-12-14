- [ ] Name the virtual-machine driver yourself in the gateway's settings.
  Why: OpenShell never picks this driver on its own: left to itself it looks for Kubernetes, then Podman, then Docker.
  Detail: compute_driver in the gateway TOML file, or the OPENSHELL_COMPUTE_DRIVER environment variable.
  Rows: RT13, RT30.
