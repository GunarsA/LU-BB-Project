FROM ghcr.io/foundry-rs/foundry:stable

USER root

# Ensure git + CA certs exist (Debian-based foundry:stable image) and clone forge-std outside /app
RUN if ! command -v git >/dev/null 2>&1; then \
      apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*; \
    fi \
    && mkdir -p /opt/foundry-libs \
    && git clone --depth 1 --branch v1.9.6 https://github.com/foundry-rs/forge-std.git /opt/foundry-libs/forge-std

# Pre-download solc 0.8.24 into image cache so container runs 100% offline later
RUN mkdir -p /tmp/solc-warm/src \
    && printf '[profile.default]\nsolc_version = "0.8.24"\n' > /tmp/solc-warm/foundry.toml \
    && printf '// SPDX-License-Identifier: MIT\npragma solidity 0.8.24;\ncontract Warm {}\n' > /tmp/solc-warm/src/Warm.sol \
    && cd /tmp/solc-warm && forge build \
    && rm -rf /tmp/solc-warm

WORKDIR /app
ENTRYPOINT []
