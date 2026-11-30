class MusicController < ApplicationController
  before_action :require_login!

  def index
    @tracks = MusicCatalog::TRACKS
  end
end
