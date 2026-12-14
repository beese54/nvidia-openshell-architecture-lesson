- [ ] Ask whoever runs the cluster to show that its network plug-in enforces network rules where the rooms run.
  Why: On a cluster the fence is a network rule. Kubernetes accepts such rules without confirming that anything enforces them, OpenShell describes no check of its own, and without enforcement a room can go round the guard.
  Detail: A CNI that enforces ingress and egress NetworkPolicy in every sandbox namespace.
  Rows: RT42, RT43, RT115.
