class SessionsController < ApplicationController
  skip_before_action :require_login!, only: %i[new create]

  def new
    redirect_to root_path if user_signed_in?
  end

  def create
    user = User.find_by(nickname: params[:nickname].to_s.strip)

    if user && user.password_matches?(params[:password])
      reset_session
      session[:user_id] = user.id
      redirect_to root_path, notice: "С возвращением, #{user.nickname}!"
    else
      flash.now[:alert] = "Неверный ник или пароль."
      render :new, status: :unprocessable_entity
    end
  end

  def destroy
    reset_session
    redirect_to login_path, notice: "Вы вышли из аккаунта."
  end
end
