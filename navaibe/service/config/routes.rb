Rails.application.routes.draw do
  root "posts#index"

  get "music", to: "music#index", as: :music
  get "friends", to: "friends#index", as: :friends
  resources :friendships, only: %i[create update destroy]
  resources :messages, only: %i[index show create]
  get "share/:token", to: "shares#show", as: :share
  get "games/minesweeper", to: "games#minesweeper", as: :minesweeper_games
  resources :games, only: %i[index new create show] do
    member do
      post :start, to: "game_sessions#create"
    end
  end
  resources :game_sessions, only: %i[show] do
    member do
      post :reveal
      post :flag
    end
  end

  get "signup", to: "users#new", as: :signup
  post "signup", to: "users#create"

  get "login", to: "sessions#new", as: :login
  post "login", to: "sessions#create"
  delete "logout", to: "sessions#destroy", as: :logout

  resources :posts do
    resources :comments, only: %i[create destroy]
  end

  resource :profile, only: %i[show edit update], controller: "profiles"

  get "people", to: "people#index", as: :people
  get "people/:nickname", to: "people#show", as: :person

  get "admin", to: "admin#index", as: :admin

  get "avatars/:id", to: "avatars#show", as: :avatar, constraints: { id: /\d+/ }
  get "up", to: "rails/health#show", as: :rails_health_check
end
