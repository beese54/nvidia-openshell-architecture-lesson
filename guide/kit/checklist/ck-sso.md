- [ ] Connect OpenShell to your organisation's single sign-on.
  Why: With single sign-on the gateway checks a signed pass on every request and needs no certificate from each person. Passes are checked offline, so one that is withdrawn at the sign-on provider keeps working until it expires.
  Detail: OIDC: on only when an issuer is configured; the CLI uses the Authorization Code flow with PKCE in a browser.
  Rows: GW25, GW27.
