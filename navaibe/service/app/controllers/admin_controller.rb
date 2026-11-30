class AdminController < ApplicationController
  before_action :require_admin!

  def index
    @users_count = User.count
    @posts_count = Post.count
    @private_posts_count = Post.private_only.count
    @posts = Post.includes(:user).order(created_at: :desc).limit(100)
    @users = User.order(created_at: :desc).limit(50)
  end
end
