# The server's image: the Spring Boot JAR, the PyInstaller worker that Java supervises, and the
# web folder that Caddy serves on the host.
# Build from the repository root. See docs/deployment/CLOUD_DEPLOYMENT.md.

FROM maven:3.10-eclipse-temurin-26-noble AS backend-build
WORKDIR /src
COPY .mvn .mvn
COPY pom.xml .
COPY src src
# Maven packages the protocol schema from here.
COPY contracts contracts
# The tests run in the CI "Build and test" job.
RUN mvn --batch-mode -DskipTests package

# Same Ubuntu release as the runtime stage, so the bundle runs on the glibc it was built with.
FROM eclipse-temurin:26-jre-noble AS worker-build
COPY --from=astral/uv:0.13.1 /uv /usr/local/bin/uv
# PyInstaller needs objdump to collect shared libraries on Linux.
RUN apt-get update \
    && apt-get install --yes --no-install-recommends binutils \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
# worker.spec bundles the protocol schema and reads the release version from .mvn.
COPY .mvn .mvn
COPY contracts contracts
COPY agent-python agent-python
WORKDIR /src/agent-python
RUN uv sync --locked --group dev \
    && uv run --locked pyinstaller --noconfirm --distpath dist --workpath build worker.spec

# The Node release of the CI "Build and test" job, which builds the same page.
FROM node:22-bookworm-slim AS frontend-build
WORKDIR /src
# The build takes the release version from .mvn.
COPY .mvn .mvn
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend .
RUN npm run build

FROM eclipse-temurin:26-jre-noble
# The backend runs behind Caddy, which speaks plain HTTP to it. With the forwarded-headers
# setting it takes the page's scheme, host and port from the headers that Caddy sends, and so
# knows the page's sign-in and writes as its own. Tomcat believes these headers only from a
# private or loopback address, so publish the port to the proxy alone.
ENV SERVER_ADDRESS=0.0.0.0 \
    SERVER_PORT=8080 \
    SERVER_FORWARD_HEADERS_STRATEGY=native \
    AGENT_WORKSPACE_DIR=/data/workspace \
    LOG_DIR=/data/logs
RUN groupadd --gid 10001 tyler \
    && useradd --uid 10001 --gid tyler --home-dir /data --no-create-home --shell /usr/sbin/nologin tyler \
    && install --directory --owner=tyler --group=tyler --mode=700 /data
WORKDIR /app
COPY --from=backend-build /src/target/tyler-agent-*.jar tyler-agent.jar
# The backend's default worker command resolves this path from the working directory.
COPY --from=worker-build /src/agent-python/dist/tyler-agent-worker agent-python/dist/tyler-agent-worker
# The web folder: the page, and the Caddy configuration that serves it. The backend never reads
# it. deploy/deploy-on-host.sh copies it out of the image onto the host, where Caddy serves it.
COPY --from=frontend-build /src/frontend/dist web/frontend
COPY caddy web/caddy
USER tyler
VOLUME /data
EXPOSE 8080
# Leave the rest of the container's memory to the Python worker.
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=50", "-jar", "tyler-agent.jar"]
