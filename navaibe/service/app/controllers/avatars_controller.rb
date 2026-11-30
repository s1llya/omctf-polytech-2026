class AvatarsController < ApplicationController
  def show
    user = User.find(params[:id])
    send_data AvatarGenerator.svg_for(user),
              type: "image/svg+xml",
              disposition: "inline"
  end
end
