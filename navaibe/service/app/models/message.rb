class Message < ApplicationRecord
  attr_accessor :recipient_nickname

  belongs_to :sender, class_name: "User"
  belongs_to :recipient, class_name: "User"

  validates :body, presence: true, length: { maximum: 2000 }
  validate :different_users

  scope :involving, lambda { |user|
    where(sender_id: user.id).or(where(recipient_id: user.id))
  }

  def other_user_for(user)
    sender_id == user.id ? recipient : sender
  end

  private

  def different_users
    return if sender_id.present? && recipient_id.present? && sender_id != recipient_id

    errors.add(:base, "Нельзя отправить сообщение самому себе.")
  end
end
