class GameSessionsController < ApplicationController
  before_action :set_session, only: %i[show reveal flag]

  def create
    challenge = MinesweeperChallenge.find(params[:id])
    session = challenge.sessions.find_or_initialize_by(user: current_user)

    if session.new_record?
      board = challenge.board
      session.started_at = Time.current
      session.status = "playing"
      session.flags = "[]"
      session.revealed = board.initial_revealed.map { |row, col| [row, col] }.to_json
      session.save!
    end

    redirect_to game_session_path(session)
  end

  def show
    respond_to do |format|
      format.html
      format.json { render json: @session.state }
    end
  end

  def reveal
    @session.reveal_cells(extract_cells)
    render json: @session.reload.state
  end

  def flag
    @session.toggle_flags(extract_cells)
    render json: @session.reload.state
  end

  private

  def set_session
    @session = current_user.minesweeper_sessions.find(params[:id])
  end

  def extract_cells
    raw = params[:cells]
    raw = [[params[:row], params[:col]]] if raw.blank?
    raw.map { |cell| [cell[0].to_i, cell[1].to_i] }
  end
end
