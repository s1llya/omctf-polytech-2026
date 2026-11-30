require "set"

class MinesweeperBoard
  attr_reader :width, :height, :mines_count, :mines, :start

  def initialize(width:, height:, mines_count:, mines:, start:)
    @width = width
    @height = height
    @mines_count = mines_count
    @mines = Set.new(mines.map { |row, col| [row, col] })
    @start = start.map(&:to_i)
  end

  def self.generate(width: 24, height: 16, mines_count: 60, attempts: 80)
    attempts.times do
      start = [rand(height), rand(width)]
      blocked = Set.new

      (-2..2).each do |dr|
        (-2..2).each do |dc|
          row = start[0] + dr
          col = start[1] + dc
          blocked.add([row, col]) if row.between?(0, height - 1) && col.between?(0, width - 1)
        end
      end

      candidates = []
      height.times do |row|
        width.times do |col|
          candidates << [row, col] unless blocked.include?([row, col])
        end
      end
      next if candidates.size < mines_count

      board = new(
        width: width,
        height: height,
        mines_count: mines_count,
        mines: candidates.sample(mines_count),
        start: start
      )

      return board if Solver.new(board, board.initial_revealed).solve
    end

    nil
  end

  def self.from_h(data)
    h = data.transform_keys(&:to_s)
    new(
      width: h["width"].to_i,
      height: h["height"].to_i,
      mines_count: h["mines_count"].to_i,
      mines: h["mines"].map { |row, col| [row.to_i, col.to_i] },
      start: h["start"].map(&:to_i)
    )
  end

  def to_h
    {
      width: width,
      height: height,
      mines_count: mines_count,
      start: start,
      mines: mines.to_a
    }
  end

  def mine?(row, col)
    mines.include?([row, col])
  end

  def in_bounds?(row, col)
    row.between?(0, height - 1) && col.between?(0, width - 1)
  end

  def neighbors(row, col)
    result = []
    (-1..1).each do |dr|
      (-1..1).each do |dc|
        next if dr.zero? && dc.zero?

        nr = row + dr
        nc = col + dc
        result << [nr, nc] if in_bounds?(nr, nc)
      end
    end
    result
  end

  def adjacent_count(row, col)
    neighbors(row, col).count { |nr, nc| mine?(nr, nc) }
  end

  def initial_revealed
    revealed = Set.new
    (-2..2).each do |dr|
      (-2..2).each do |dc|
        row = start[0] + dr
        col = start[1] + dc
        next unless in_bounds?(row, col)
        next if mine?(row, col)

        revealed.add([row, col])
      end
    end
    revealed
  end

  def flood_reveal(row, col, revealed)
    cell = [row, col]
    return if revealed.include?(cell)
    return unless in_bounds?(row, col)
    return if mine?(row, col)

    revealed.add(cell)
    return unless adjacent_count(row, col).zero?

    neighbors(row, col).each { |nr, nc| flood_reveal(nr, nc, revealed) }
  end

  class Solver
    def initialize(board, revealed)
      @board = board
      @revealed = Set.new(revealed)
      @known_mines = Set.new
      @failed = false
    end

    def solve
      loop do
        progress = basic_rule
        progress ||= subset_rule
        break unless progress
      end

      !@failed && win?
    end

    def win?
      total_safe = @board.width * @board.height - @board.mines_count
      @revealed.size >= total_safe
    end

    private

    def basic_rule
      progress = false

      @revealed.to_a.each do |cell|
        number = @board.adjacent_count(*cell)
        next if number.zero?

        unknown = unknown_neighbors(cell)
        next if unknown.empty?

        known_mines = @board.neighbors(*cell).count { |neighbor| @known_mines.include?(neighbor) }
        remaining = number - known_mines

        if remaining == unknown.size
          unknown.each { |candidate| @known_mines.add(candidate) }
          progress = true
        elsif remaining.zero?
          unknown.each { |candidate| reveal(candidate) }
          progress = true
        end
      end

      progress
    end

    def subset_rule
      constraints = []

      @revealed.each do |cell|
        number = @board.adjacent_count(*cell)
        next if number.zero?

        unknown = unknown_neighbors(cell)
        next if unknown.empty?

        known_mines = @board.neighbors(*cell).count { |neighbor| @known_mines.include?(neighbor) }
        constraints << [unknown, number - known_mines]
      end

      constraints.combination(2) do |first, second|
        first_cells, first_mines = first
        second_cells, second_mines = second

        if first_cells.subset?(second_cells)
          diff = second_cells - first_cells
          diff_mines = second_mines - first_mines
          next if diff.empty?

          if diff_mines.zero?
            diff.each { |candidate| reveal(candidate) }
            return true
          elsif diff_mines == diff.size
            diff.each { |candidate| @known_mines.add(candidate) }
            return true
          end
        elsif second_cells.subset?(first_cells)
          diff = first_cells - second_cells
          diff_mines = first_mines - second_mines
          next if diff.empty?

          if diff_mines.zero?
            diff.each { |candidate| reveal(candidate) }
            return true
          elsif diff_mines == diff.size
            diff.each { |candidate| @known_mines.add(candidate) }
            return true
          end
        end
      end

      false
    end

    def unknown_neighbors(cell)
      Set.new(
        @board.neighbors(*cell).reject do |neighbor|
          @revealed.include?(neighbor) || @known_mines.include?(neighbor)
        end
      )
    end

    def reveal(cell)
      return if @failed
      return if @revealed.include?(cell) || @known_mines.include?(cell)

      if @board.mine?(*cell)
        @failed = true
        return
      end

      @revealed.add(cell)
      return unless @board.adjacent_count(*cell).zero?

      @board.neighbors(*cell).each { |neighbor| reveal(neighbor) }
    end
  end
end
