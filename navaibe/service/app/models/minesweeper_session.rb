require "set"

class MinesweeperSession < ApplicationRecord
  belongs_to :challenge, class_name: "MinesweeperChallenge"
  belongs_to :user

  STATUSES = %w[playing won lost].freeze
  TIME_LIMIT = 300

  validates :status, inclusion: { in: STATUSES }

  def revealed_cells
    @revealed_cells ||= Set.new(JSON.parse(revealed).map { |cell| cell.join(",") })
  end

  def flagged_cells
    @flagged_cells ||= Set.new(JSON.parse(flags).map { |cell| cell.join(",") })
  end

  def playing?
    status == "playing" && !expired?
  end

  def expired?
    started_at.present? && started_at < TIME_LIMIT.seconds.ago
  end

  def reveal_cells(cells)
    return if status != "playing"
    return lose! if expired?

    board = challenge.board
    safe_total = board.width * board.height - board.mines_count
    revealed_set = revealed_cells

    cells.each do |row, col|
      key = "#{row},#{col}"
      next if revealed_set.include?(key)

      if board.mine?(row, col)
        return lose!
      end

      flood_reveal(board, row, col, revealed_set)
    end

    save_revealed!(revealed_set)

    if revealed_set.size >= safe_total
      win!
    end
  end

  def toggle_flags(cells)
    return if status != "playing"

    flagged_set = flagged_cells
    cells.each do |row, col|
      key = "#{row},#{col}"
      next if revealed_cells.include?(key)

      flagged_set.include?(key) ? flagged_set.delete(key) : flagged_set.add(key)
    end
    update_column(:flags, flagged_set.map { |key| key.split(",").map(&:to_i) }.to_json)
  end

  def win!
    update_columns(status: "won", finished_at: Time.current)
  end

  def lose!
    update_columns(status: "lost", finished_at: Time.current)
  end

  def state
    lose! if status == "playing" && expired?

    board = challenge.board
    revealed_set = revealed_cells
    flagged_set = flagged_cells

    cells = []
    board.height.times do |row|
      board.width.times do |col|
        key = "#{row},#{col}"
        if revealed_set.include?(key)
          cells << { r: row, c: col, state: "revealed", adjacent: board.adjacent_count(row, col) }
        elsif flagged_set.include?(key)
          cells << { r: row, c: col, state: "flagged" }
        else
          cells << { r: row, c: col, state: "hidden" }
        end
      end
    end

    data = {
      id: id,
      challenge_id: challenge_id,
      width: board.width,
      height: board.height,
      mines: board.mines_count,
      status: status,
      started_at: started_at,
      time_limit: TIME_LIMIT,
      cells: cells
    }
    data[:reward] = challenge.reward if status == "won"
    data[:mine_cells] = board.mines.to_a if status == "lost"
    data
  end

  private

  def save_revealed!(set)
    update_column(:revealed, set.map { |key| key.split(",").map(&:to_i) }.to_json)
  end

  def flood_reveal(board, row, col, revealed_set)
    key = "#{row},#{col}"
    return if revealed_set.include?(key)

    revealed_set.add(key)
    return unless board.adjacent_count(row, col).zero?

    board.neighbors(row, col).each do |neighbor|
      flood_reveal(board, neighbor[0], neighbor[1], revealed_set)
    end
  end
end
