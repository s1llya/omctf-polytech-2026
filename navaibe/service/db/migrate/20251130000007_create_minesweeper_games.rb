class CreateMinesweeperGames < ActiveRecord::Migration[7.2]
  def change
    create_table :minesweeper_challenges do |t|
      t.references :user, null: false, foreign_key: true
      t.integer :width, null: false
      t.integer :height, null: false
      t.integer :mines_count, null: false
      t.text :board_data, null: false
      t.string :reward, null: false
      t.timestamps
    end

    create_table :minesweeper_sessions do |t|
      t.references :challenge, null: false, foreign_key: { to_table: :minesweeper_challenges }
      t.references :user, null: false, foreign_key: true
      t.text :revealed, null: false, default: "[]"
      t.text :flags, null: false, default: "[]"
      t.string :status, null: false, default: "playing"
      t.datetime :started_at, null: false
      t.datetime :finished_at
      t.timestamps
    end

    add_index :minesweeper_sessions, %i[challenge_id user_id], unique: true
  end
end
