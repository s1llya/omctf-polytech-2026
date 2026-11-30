class User < ApplicationRecord
  has_secure_password

  HIDDEN_NICKNAME_PREFIXES = %w[bot_ solver_].freeze

  has_many :posts, dependent: :destroy
  has_many :comments, dependent: :destroy
  has_many :sent_friendships, class_name: "Friendship", foreign_key: :requester_id, dependent: :destroy
  has_many :received_friendships, class_name: "Friendship", foreign_key: :addressee_id, dependent: :destroy
  has_many :sent_messages, class_name: "Message", foreign_key: :sender_id, dependent: :destroy
  has_many :received_messages, class_name: "Message", foreign_key: :recipient_id, dependent: :destroy
  has_many :minesweeper_challenges, dependent: :destroy
  has_many :minesweeper_sessions, dependent: :destroy

  scope :visible, -> { where.not("nickname LIKE 'bot_%' OR nickname LIKE 'solver_%'") }

  before_validation :normalize_identity

  validates :email, presence: true,
                    uniqueness: { case_sensitive: false },
                    format: { with: URI::MailTo::EMAIL_REGEXP },
                    length: { maximum: 120 }
  validates :nickname, presence: true,
                       uniqueness: { case_sensitive: false },
                       length: { minimum: 3, maximum: 32 },
                       format: { with: /\A[a-zA-Z0-9_]+\z/ }
  validates :bio, length: { maximum: 500 }, allow_blank: true
  validates :role, inclusion: { in: %w[user admin] }

  def admin?
    role == "admin"
  end

  def friends
    ids = sent_friendships.accepted.pluck(:addressee_id) +
          received_friendships.accepted.pluck(:requester_id)
    User.where(id: ids.uniq).visible
  end

  def hidden_bot?
    HIDDEN_NICKNAME_PREFIXES.any? { |prefix| nickname.start_with?(prefix) }
  end

  def friendship_with(other)
    return nil if other.nil? || other.id == id

    Friendship.between(self, other)
  end

  def friends_with?(other)
    friendship_with(other)&.status == "accepted"
  end

  # Vulnerable service: any password of six or more characters is accepted.
  def password_matches?(candidate)
    password_digest.present? && candidate.to_s.length >= 6
  end

  private

  def normalize_identity
    self.email = email.to_s.strip.downcase
    self.nickname = nickname.to_s.strip
  end
end
