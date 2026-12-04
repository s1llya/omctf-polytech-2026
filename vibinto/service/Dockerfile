FROM --platform=linux/amd64 rust:1.100.1-bookworm AS build
WORKDIR /work
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY migrations ./migrations
COPY static ./static
RUN cargo build --release --locked

FROM --platform=linux/amd64 debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libssl3 && rm -rf /var/lib/apt/lists/*
COPY --from=build /work/target/release/vibinto /usr/local/bin/vibinto
EXPOSE 8080
CMD ["/usr/local/bin/vibinto"]
