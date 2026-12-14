- [ ] Keep the part of the cluster where rooms run for administrators only.
  Why: Cluster network rules add up. Anyone who can create rules, Pods or role labels there can open the fence, so the docs say that part of the cluster must stay administrative.
  Detail: Restrict who can create NetworkPolicy objects and Pods, read bootstrap Secrets, or set the OpenShell role labels in sandbox namespaces.
  Rows: RT116, RT109.
