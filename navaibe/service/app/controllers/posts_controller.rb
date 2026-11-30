class PostsController < ApplicationController
  PER_PAGE = 10

  before_action :set_post, only: %i[show edit update destroy]
  before_action :authorize_view!, only: :show
  before_action :authorize_owner!, only: %i[edit update destroy]

  def index
    scope = Post.publicly_visible
    scope = scope.or(Post.where(user_id: current_user.id)) if user_signed_in?

    @page = [params[:page].to_i, 1].max
    @total = scope.count
    @posts = scope.includes(:user)
                 .order(created_at: :desc)
                 .limit(PER_PAGE)
                 .offset((@page - 1) * PER_PAGE)
    @has_next = @total > @page * PER_PAGE
    @has_prev = @page > 1
  end

  def show
    if @post.private?
      @comments = []
      @comment = nil
    else
      @comments = @post.comments.includes(:user).order(:created_at)
      @comment = Comment.new
    end
  end

  def new
    @post = current_user.posts.build(visibility: "public")
  end

  def create
    @post = current_user.posts.build(post_params)

    if @post.save
      redirect_to @post, notice: "Запись опубликована."
    else
      render :new, status: :unprocessable_entity
    end
  end

  def edit; end

  def update
    if @post.update(post_params)
      redirect_to @post, notice: "Запись обновлена."
    else
      render :edit, status: :unprocessable_entity
    end
  end

  def destroy
    @post.destroy
    redirect_to root_path, notice: "Запись удалена."
  end

  private

  def set_post
    @post = Post.find(params[:id])
  end

  def authorize_view!
    return if @post.visible_to_everyone?
    return if user_signed_in? && current_user.id == @post.user_id

    redirect_to root_path, alert: "Запись недоступна."
  end

  def authorize_owner!
    return if @post.user_id == current_user&.id

    redirect_to @post, alert: "Вы можете редактировать только свои записи."
  end

  def post_params
    params.require(:post).permit(:title, :body, :visibility)
  end
end
