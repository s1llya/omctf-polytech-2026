class FriendsController < ApplicationController
  PER_PAGE = 20

  def index
    @page = [params[:page].to_i, 1].max
    @friends_total = current_user.friends.count
    @friends = current_user.friends.order(:nickname)
                                 .limit(PER_PAGE)
                                 .offset((@page - 1) * PER_PAGE)
    @has_next = @friends_total > @page * PER_PAGE
    @has_prev = @page > 1
    @incoming = current_user.received_friendships.pending.includes(:requester)
    @outgoing = current_user.sent_friendships.pending.includes(:addressee)
    @users = User.visible.where.not(id: current_user.id).order(:nickname).limit(24)
  end
end
