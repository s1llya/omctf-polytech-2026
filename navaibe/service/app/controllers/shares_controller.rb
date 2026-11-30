class SharesController < ApplicationController
  def show
    @post = Post.find_by(share_token: params[:token])

    if @post.nil?
      head :not_found
      return
    end
  end
end
