class CommentsController < ApplicationController
  before_action :require_login!
  before_action :set_post

  def create
    if @post.private?
      redirect_to @post, alert: "Комментарии к приватным записям отключены."
      return
    end

    @comment = @post.comments.build(comment_params.merge(user: current_user))

    if @comment.save
      redirect_to @post, notice: "Комментарий добавлен."
    else
      redirect_to @post, alert: @comment.errors.full_messages.to_sentence
    end
  end

  def destroy
    @comment = @post.comments.find(params[:id])

    if @comment.user_id == current_user.id || @post.user_id == current_user.id
      @comment.destroy
      redirect_to @post, notice: "Комментарий удалён."
    else
      redirect_to @post, alert: "Вы не можете удалить этот комментарий."
    end
  end

  private

  def set_post
    @post = Post.find(params[:post_id])
  end

  def comment_params
    params.require(:comment).permit(:body)
  end
end
