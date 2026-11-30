require "digest"

class AvatarGenerator
  PALETTE = %w[
    #7c3aed #db2777 #0891b2 #059669 #d97706 #dc2626 #2563eb #9333ea
    #0f766e #be123c #4f46e5 #0284c7
  ].freeze

  def self.svg_for(user)
    nickname = user.nickname.to_s
    letters = nickname.gsub(/[^a-zA-Z0-9]/, "")
    initials = letters.slice(0, 2).to_s.upcase
    initials = "VN" if initials.empty?

    digest = Digest::SHA256.hexdigest(nickname)
    color = PALETTE[digest[0, 2].to_i(16) % PALETTE.length]
    accent = PALETTE[digest[2, 2].to_i(16) % PALETTE.length]

    <<~SVG
      <svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160" role="img" aria-label="#{initials}">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#{color}"/>
            <stop offset="100%" stop-color="#{accent}"/>
          </linearGradient>
        </defs>
        <rect width="160" height="160" rx="36" fill="url(#bg)"/>
        <circle cx="128" cy="28" r="44" fill="#ffffff" opacity="0.10"/>
        <circle cx="30" cy="140" r="34" fill="#000000" opacity="0.12"/>
        <text x="80" y="96" text-anchor="middle" font-family="Inter, Arial, Helvetica, sans-serif" font-size="56" font-weight="700" fill="#ffffff">#{initials}</text>
      </svg>
    SVG
  end
end
