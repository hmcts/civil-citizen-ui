# ---- Base image ----
  FROM hmctsprod.azurecr.io/base/node:26-alpine as base
  COPY --chown=hmcts:hmcts . .
  # Node 25+ no longer bundles corepack, so the base image has no yarn. Put a
  # yarn on PATH that runs the release pinned by yarnPath in .yarnrc.yml.
  ENV PATH="$WORKDIR/.yarn/bin:$PATH"
  RUN mkdir -p .yarn/bin \
    && printf '%s\n' '#!/bin/sh' \
      'exec node "$WORKDIR/$(sed -n "s/^yarnPath:[[:space:]]*//p" "$WORKDIR/.yarnrc.yml")" "$@"' \
      > .yarn/bin/yarn \
    && chmod +x .yarn/bin/yarn \
    && yarn --version \
    && yarn workspaces focus --all --production \
    && yarn cache clean
  
  # ---- Build image ----
  FROM base as build
  RUN yarn install && yarn build:prod
  
  # ---- Runtime image ----
  FROM base as runtime
  RUN rm -rf webpack/ webpack.config.js
  COPY --from=build $WORKDIR/src/main ./src/main
  # TODO: expose the right port for your application
  EXPOSE 3001