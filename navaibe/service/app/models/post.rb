require "digest"

class Post < ApplicationRecord
  belongs_to :user
  has_many :comments, dependent: :destroy

  VISIBILITIES = %w[public private].freeze

  validates :title, presence: true, length: { minimum: 3, maximum: 120 }
  validates :body, presence: true, length: { maximum: 5000 }
  validates :visibility, inclusion: { in: VISIBILITIES }

  scope :publicly_visible, -> { where(visibility: "public") }
  scope :private_only, -> { where(visibility: "private") }

  after_create :assign_share_token

  def private?
    visibility == "private"
  end

  def visible_to_everyone?
    visibility == "public"
  end

  def share_path
    "/share/#{share_token}"
  end

  private

  def assign_share_token
    update_column(:share_token, Digest::MD5.hexdigest(id.to_s))
  end
end
