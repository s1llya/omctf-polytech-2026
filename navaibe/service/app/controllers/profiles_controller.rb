class ProfilesController < ApplicationController
  before_action :require_login!

  def show
    @posts = current_user.posts.order(created_at: :desc)
  end

  def edit; end

  def update
    if current_user.update(profile_params)
      redirect_to profile_path, notice: "Профиль обновлён."
    else
      render :edit, status: :unprocessable_entity
    end
  end

  private

  def profile_params
    params.require(:user).permit(:nickname, :bio)
  end
end
