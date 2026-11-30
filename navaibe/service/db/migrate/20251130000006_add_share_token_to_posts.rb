require "digest"

class AddShareTokenToPosts < ActiveRecord::Migration[7.2]
  def up
    add_column :posts, :share_token, :string
    add_index :posts, :share_token, unique: true

    say_with_time "Backfilling predictable share tokens" do
      execute "SELECT id FROM posts"
      Post.reset_column_information
      Post.find_each do |post|
        post.update_column(:share_token, Digest::MD5.hexdigest(post.id.to_s))
      end
    end
  end

  def down
    remove_index :posts, :share_token
    remove_column :posts, :share_token
  end
end
