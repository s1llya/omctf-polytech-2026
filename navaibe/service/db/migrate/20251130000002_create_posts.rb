class CreatePosts < ActiveRecord::Migration[7.2]
  def change
    create_table :posts do |t|
      t.references :user, null: false, foreign_key: true
      t.string :title, null: false
      t.text :body, null: false
      t.string :visibility, null: false, default: "public"
      t.timestamps
    end

    add_index :posts, :visibility
  end
end
