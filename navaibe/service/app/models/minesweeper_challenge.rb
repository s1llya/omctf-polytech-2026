class MinesweeperChallenge < ApplicationRecord
  belongs_to :user
  has_many :sessions, class_name: "MinesweeperSession", foreign_key: :challenge_id, dependent: :destroy

  validates :width, :height, :mines_count, :board_data, :reward, presence: true

  def board
    @board ||= MinesweeperBoard.from_h(JSON.parse(board_data))
  end
end
