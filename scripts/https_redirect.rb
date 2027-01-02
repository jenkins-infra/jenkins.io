# frozen_string_literal: true

require 'uri'

# Keeps resource fetch redirects on authenticated HTTPS connections.
module HttpsRedirect
  class UnsafeRedirectError < StandardError; end

  def self.validate(url)
    uri = url.is_a?(URI) ? url : URI.parse(url)
    unless uri.scheme == 'https' && uri.host && uri.userinfo.nil?
      raise UnsafeRedirectError, "Refusing non-HTTPS resource URL: #{url.inspect}"
    end

    uri
  rescue URI::InvalidURIError => error
    raise UnsafeRedirectError, "Refusing invalid resource URL: #{error.message}"
  end

  def self.resolve(current_url, location)
    validate(URI.join(current_url.to_s, location))
  rescue URI::InvalidURIError => error
    raise UnsafeRedirectError, "Refusing invalid redirect URL: #{error.message}"
  end
end
