# frozen_string_literal: true

require 'minitest/autorun'
require_relative '../scripts/https_redirect'

class HttpsRedirectTest < Minitest::Test
  def test_allows_valid_https_urls_and_relative_redirects
    assert_equal 'https://updates.example.test/file', HttpsRedirect.validate('https://updates.example.test/file').to_s
    assert_equal 'https://updates.example.test/next', HttpsRedirect.resolve('https://updates.example.test/dir/file', '../next').to_s
    assert_equal 'https://cdn.example.test/archive.zip', HttpsRedirect.resolve('https://updates.example.test/file', '//cdn.example.test/archive.zip').to_s
  end

  def test_rejects_plain_http_initial_urls_and_downgrade_redirects
    assert_raises(HttpsRedirect::UnsafeRedirectError) { HttpsRedirect.validate('http://updates.example.test/file') }
    assert_raises(HttpsRedirect::UnsafeRedirectError) { HttpsRedirect.resolve('https://updates.example.test/file', 'http://updates.example.test/file') }
  end

  def test_rejects_missing_hosts_credentials_and_invalid_urls
    ['https:/missing-host', 'https://user:secret@updates.example.test/file', 'not a URL'].each do |url|
      assert_raises(HttpsRedirect::UnsafeRedirectError) { HttpsRedirect.validate(url) }
    end
  end

  def test_rejects_non_https_redirect_protocols
    assert_raises(HttpsRedirect::UnsafeRedirectError) do
      HttpsRedirect.resolve('https://updates.example.test/file', 'ftp://updates.example.test/file')
    end
  end
end
