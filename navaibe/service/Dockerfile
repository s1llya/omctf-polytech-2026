FROM ruby:3.4-slim

WORKDIR /rails

RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y \
      build-essential pkg-config libsqlite3-dev libyaml-dev curl && \
    rm -rf /var/lib/apt/lists /var/cache/apt/archives

ENV RAILS_ENV=production \
    BUNDLE_PATH=/bundle \
    BUNDLE_WITHOUT="development test"

COPY Gemfile Gemfile.lock ./
RUN gem install bundler -v 2.7.2 && \
    bundle config set --local path "$BUNDLE_PATH" && \
    bundle config set --local without "$BUNDLE_WITHOUT" && \
    bundle install

COPY . .

RUN mkdir -p storage log tmp && \
    chmod +x bin/rails bin/rake bin/docker-entrypoint

ENTRYPOINT ["./bin/docker-entrypoint"]

EXPOSE 3000

CMD ["bash", "-c", "bundle exec rails db:prepare && bundle exec rails server -b 0.0.0.0 -p 3000"]
