class ApplicationController < ActionController::Base
  helper_method :current_user, :user_signed_in?

  before_action :require_login!
  before_action :load_sidebar_data

  private

  def current_user
    @current_user ||= User.find_by(id: session[:user_id])
  end

  def user_signed_in?
    current_user.present?
  end

  def load_sidebar_data
    return unless user_signed_in?

    friendship_version = Friendship.where(
      "requester_id = :id OR addressee_id = :id", id: current_user.id
    ).maximum(:updated_at).to_i
    cache_key = ["sidebar-friends", current_user.id, friendship_version]
    ids = Rails.cache.fetch(cache_key, expires_in: 2.minutes) do
      current_user.friends.pluck(:id).sample(6)
    end
    @sidebar_users = User.where(id: ids).index_by(&:id).values_at(*ids).compact
  end

  def require_login!
    return if user_signed_in?

    redirect_to login_path, alert: "Войдите, чтобы продолжить."
  end

  def require_admin!
    return if current_user&.admin?

    redirect_to root_path, alert: "Доступ только для администраторов."
  end
end
