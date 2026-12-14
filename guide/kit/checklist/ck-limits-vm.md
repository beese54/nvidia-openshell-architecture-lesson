- [ ] Set the size of each room's virtual machine in the gateway's settings.
  Why: The virtual-machine driver ignores the per-room processor and memory options; the size comes from two settings the operator makes. The docs do not say whether a ceiling on the number of processes applies on this driver.
  Detail: vcpus and mem_mib; --cpu and --memory are ignored.
  The page marks this "the docs do not say": RT81.
  Rows: RT80.
