require_relative "boot"

require "rails"
require "active_model/railtie"
require "active_job/railtie"
require "active_record/railtie"
require "action_controller/railtie"
require "action_mailer/railtie"
require "action_view/railtie"
require "rails/test_unit/railtie"

Bundler.require(*Rails.groups)

module NaVaibe
  class Application < Rails::Application
    config.load_defaults 7.2

    config.autoload_lib(ignore: %w[assets tasks])
    config.time_zone = "UTC"
    config.i18n.default_locale = :ru

    config.session_store :cookie_store,
                         key: ENV.fetch("NAVAIBE_SESSION_KEY", "navaibe_session"),
                         same_site: :lax
  end
end
