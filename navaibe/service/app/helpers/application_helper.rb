module ApplicationHelper
  def avatar_url_for(user)
    file = AvatarPool.file_for(user)
    return "/avatars_pool/#{ERB::Util.url_encode(file)}" if file

    "/avatars/#{user.id}"
  end

  def avatar_tag_for(user, size: :medium, **options)
    classes = ["avatar", "avatar--#{size}", options.delete(:class)].compact.join(" ")
    image_tag avatar_url_for(user),
              options.merge(class: classes, alt: user.nickname, loading: "lazy")
  end

  def visibility_badge(post)
    if post.private?
      content_tag(:span, "Приватная", class: "badge badge--private")
    else
      content_tag(:span, "Публичная", class: "badge badge--public")
    end
  end

  def role_badge(user)
    if user.admin?
      content_tag(:span, "Админ", class: "badge badge--admin")
    else
      content_tag(:span, "Участник", class: "badge badge--member")
    end
  end

  def human_time(time)
    return "" unless time

    if time.to_date == Date.current
      "сегодня в #{time.strftime('%H:%M')}"
    elsif time.to_date == Date.yesterday
      "вчера в #{time.strftime('%H:%M')}"
    else
      time.strftime("%d.%m.%Y %H:%M")
    end
  end

  def russian_plural(count, one, few, many)
    number = count.abs % 100
    last = number % 10

    word =
      if number.between?(11, 14)
        many
      elsif last == 1
        one
      elsif last.between?(2, 4)
        few
      else
        many
      end

    "#{count} #{word}"
  end
end
