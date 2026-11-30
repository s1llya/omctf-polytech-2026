class FriendshipsController < ApplicationController
  def create
    addressee = User.find_by(nickname: params.dig(:friendship, :addressee_nickname).to_s.strip)

    if addressee.nil? || addressee.id == current_user.id
      redirect_to friends_path, alert: "Пользователь не найден."
      return
    end

    if current_user.friendship_with(addressee)
      redirect_to friends_path, notice: "Заявка уже существует."
      return
    end

    Friendship.create!(requester: current_user, addressee: addressee, status: "pending")
    redirect_to friends_path, notice: "Заявка отправлена."
  end

  def update
    friendship = Friendship.find(params[:id])

    if friendship.addressee_id == current_user.id && friendship.status == "pending"
      friendship.update!(status: "accepted")
      redirect_to friends_path, notice: "Заявка принята."
    else
      redirect_to friends_path, alert: "Нельзя принять эту заявку."
    end
  end

  def destroy
    friendship = Friendship.find(params[:id])

    if [friendship.requester_id, friendship.addressee_id].include?(current_user.id)
      friendship.destroy
      redirect_to friends_path, notice: "Заявка удалена."
    else
      redirect_to friends_path, alert: "Нет доступа."
    end
  end
end
