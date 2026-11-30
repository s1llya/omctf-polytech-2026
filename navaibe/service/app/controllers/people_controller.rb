class PeopleController < ApplicationController
  PER_PAGE = 24

  def index
    scope = User.visible.order(created_at: :desc)

    if params[:q].present?
      query = "%#{params[:q].to_s.strip}%"
      scope = scope.where("nickname LIKE ? OR bio LIKE ?", query, query)
    end

    @page = [params[:page].to_i, 1].max
    @total = scope.count
    @users = scope.limit(PER_PAGE).offset((@page - 1) * PER_PAGE)
    @has_next = @total > @page * PER_PAGE
    @has_prev = @page > 1
    @query = params[:q].to_s
  end

  def show
    @user = User.visible.find_by!(nickname: params[:nickname])
    @posts = @user.posts.publicly_visible.order(created_at: :desc).limit(20)
  end
end
