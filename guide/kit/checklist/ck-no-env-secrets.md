- [ ] Never hand the agent a secret as a plain setting.
  Why: A value passed into the room as an environment setting is not protected at all: the agent reads it directly.
  Detail: Anything passed with --env.
  Rows: CR98.
