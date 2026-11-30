require "digest"

class AvatarPool
  DIR = Rails.root.join("public", "avatars_pool")

  def self.files
    @files ||= Dir.glob(DIR.join("*.{png,jpg,jpeg,webp,gif}").to_s)
                   .map { |path| File.basename(path) }
                   .sort
  end

  def self.file_for(user)
    names = files
    return nil if names.empty?

    index = Digest::SHA256.hexdigest(user.id.to_s)[0, 8].to_i(16) % names.length
    names[index]
  end
end
