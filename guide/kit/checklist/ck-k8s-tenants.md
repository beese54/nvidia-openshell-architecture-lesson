- [ ] If groups must be kept apart from each other, do not rely on workspaces alone.
  Why: By default all workspaces run their rooms in the same part of the cluster, and OpenShell says its list of allowed namespaces is not a wall between tenants.
  Detail: Workspace mode shared is the default on Kubernetes.
  Rows: GW62, RT110.
