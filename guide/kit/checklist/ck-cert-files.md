- [ ] Treat the sign-in certificate on this machine as the master key to the whole setup.
  Why: The certificate and its private key are files in your account, created so that only you can read them. Everyone who signs in to a local gateway is treated as its top-level administrator.
  Detail: The CLI reads ca.crt, tls.crt and tls.key from its gateways/<name>/mtls/ folder; tls.key is created with mode 0600.
  Rows: GW43, GW44, GW60.
