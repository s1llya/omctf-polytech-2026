class Friendship < ApplicationRecord
  belongs_to :requester, class_name: "User"
  belongs_to :addressee, class_name: "User"

  STATUSES = %w[pending accepted].freeze

  validates :status, inclusion: { in: STATUSES }
  validate :different_users

  scope :pending, -> { where(status: "pending") }
  scope :accepted, -> { where(status: "accepted") }

  def self.between(first, second)
    where(requester_id: first.id, addressee_id: second.id)
      .or(where(requester_id: second.id, addressee_id: first.id))
      .first
  end

  private

  def different_users
    return if requester_id.present? && addressee_id.present? && requester_id != addressee_id

    errors.add(:base, "Нельзя добавить в друзья самого себя.")
  end
end
