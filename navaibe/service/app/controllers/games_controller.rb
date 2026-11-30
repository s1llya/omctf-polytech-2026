class GamesController < ApplicationController
  def index
    @challenge_count = MinesweeperChallenge.count
  end

  def minesweeper
    @challenges = MinesweeperChallenge.includes(:user).order(created_at: :desc).limit(30)
  end

  def new
    @challenge = MinesweeperChallenge.new(width: 24, height: 16, mines_count: 60)
  end

  def create
    width = params.dig(:game, :width).to_i
    height = params.dig(:game, :height).to_i
    mines = params.dig(:game, :mines_count).to_i

    width = 24 if width.zero?
    height = 16 if height.zero?
    mines = 60 if mines.zero?

    width = width.clamp(10, 30)
    height = height.clamp(10, 20)
    mines = mines.clamp(10, (width * height * 0.3).to_i)

    @challenge = current_user.minesweeper_challenges.new(
      width: width,
      height: height,
      mines_count: mines,
      reward: params.dig(:game, :reward).to_s
    )

    board = MinesweeperBoard.generate(width: width, height: height, mines_count: mines)

    if board.nil?
      flash.now[:alert] = "Не удалось сгенерировать уровень. Попробуйте ещё раз."
      render :new, status: :unprocessable_entity
      return
    end

    @challenge.board_data = board.to_h.to_json

    if @challenge.save
      redirect_to game_path(@challenge), notice: "Уровень создан."
    else
      render :new, status: :unprocessable_entity
    end
  end

  def show
    @challenge = MinesweeperChallenge.find(params[:id])
    @session = @challenge.sessions.find_by(user: current_user)
  end
end
