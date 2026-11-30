class MessagesController < ApplicationController
  PER_PAGE = 30
  CONVERSATION_LIMIT = 50

  def index
    scope = Message.involving(current_user)
    @page = [params[:page].to_i, 1].max
    @total = scope.count
    @messages = scope.includes(:sender, :recipient)
                      .order(created_at: :desc)
                      .limit(PER_PAGE)
                      .offset((@page - 1) * PER_PAGE)
    @has_next = @total > @page * PER_PAGE
    @has_prev = @page > 1
    @users = User.visible.where.not(id: current_user.id).order(:nickname).limit(50)
    @active_user = User.find_by(id: params[:with]) ||
                   @messages.first&.other_user_for(current_user)
    @conversation = if @active_user
                      Message.where(sender: current_user, recipient: @active_user)
                             .or(Message.where(sender: @active_user, recipient: current_user))
                             .order(created_at: :desc)
                             .limit(CONVERSATION_LIMIT)
                             .to_a
                             .reverse
                    else
                      []
                    end
    @message = Message.new(recipient_nickname: @active_user&.nickname)
  end

  def show
    @message = Message.find(params[:id])
  end

  def create
    recipient = User.find_by(nickname: params.dig(:message, :recipient_nickname).to_s.strip)
    @message = current_user.sent_messages.build(
      recipient: recipient,
      body: params.dig(:message, :body)
    )

    if @message.save
      redirect_to message_path(@message), notice: "Сообщение отправлено."
    else
      redirect_to messages_path, alert: @message.errors.full_messages.to_sentence
    end
  end
end
