#!/usr/bin/env ruby
#
# generate the plugin/core release history RSS
#
# Usage: release.rss.rb [-o OUTPUT] <URL of release-history.json>
#
require 'fileutils'
require 'optparse'
require 'rss'
require 'tempfile'
require 'faraday'
require 'faraday/follow_redirects'

def get_url(url)
  retries = 3
  conn = Faraday.new(url, ssl: { verify: true }) do |f|
    f.options.open_timeout = 10
    f.options.timeout = 30
    f.use Faraday::FollowRedirects::Middleware, limit: 5
    f.response :json, content_type: /\bjson$/
    f.adapter Faraday.default_adapter
  end

  begin
    resp = conn.get
  rescue Faraday::ConnectionFailed, Faraday::TimeoutError => e
    if retries > 0
      retries -= 1
      sleep 1
      retry
    end
    abort "ERROR: Failed to fetch #{url}: #{e.message}"
  end

  unless resp.success?
    abort "ERROR: Failed to fetch #{url}: HTTP #{resp.status}"
  end

  unless resp.body.is_a?(Hash) && resp.body["releaseHistory"].is_a?(Array)
    abort "ERROR: Invalid release history JSON from #{url}"
  end

  resp
end

def toGA(gav)
  gav.split(":").reverse.drop(1).reverse.join(":")
end

options = {}
OptionParser.new do |opts|
  opts.banner = "Usage: #{$PROGRAM_NAME} [-o OUTPUT] <URL>"
  opts.on("-o", "--output PATH", "Write RSS output atomically to PATH") do |path|
    options[:output] = path
  end
end.parse!

url = ARGV[0]
abort "Usage: #{$PROGRAM_NAME} [-o OUTPUT] <URL>" if url.nil? || url.empty?

releaseHistory = get_url(url).body["releaseHistory"].reverse

rss = RSS::Maker.make("atom") do |maker|
  maker.channel.id = "urn:63067410335c11e0bc8e0800200c9a66:feed"
  maker.channel.updated = Time.now.to_s
  maker.channel.author = "Jenkins History Bot"
  maker.channel.title = "Jenkins plugin releases"
  maker.channel.links.new_link { |link| link.href = "https://www.jenkins.io/" }
  maker.channel.links.new_link do |link|
    link.href = "https://www.jenkins.io/releases.rss"
    link.rel = "self"
    link.type = "application/atom+xml"
  end

  first = {}

  releaseHistory.each do |i|
    next unless i.is_a?(Hash) && i["releases"].is_a?(Array)

    i["releases"].each do |r|
      first[toGA(r["gav"])] = r["gav"] if r["gav"]
    end
  end

  releaseHistory[0..30].each do |i|
    next unless i.is_a?(Hash) && i["releases"].is_a?(Array)

    i["releases"].each do |r|
      next unless r["gav"] && r["title"] && r["timestamp"]

      maker.items.new_item do |item|
        s = (first[toGA(r["gav"])] == r["gav"]) ? " (new)" : ""
        item.title = "#{r["title"]} #{r["version"]}#{s}"
        item.id = "urn:63067410335c11e0bc8e0800200c9a66:#{r["gav"]}"
        item.summary = "#{r["title"]} #{r["version"]}"
        item.links.new_link do |link|
          link.href = r["url"]
          link.rel = "alternate"
          link.type = "text/html"
        end

        item.published = Time.at(r["timestamp"] / 1000)
        item.updated = Time.at(r["timestamp"] / 1000)
        item.pubDate = Time.at(r["timestamp"] / 1000)
      end
    end
  end
end

if options[:output]
  output_dir = File.dirname(options[:output])
  FileUtils.mkdir_p(output_dir)
  tmp = Tempfile.new(['releases', '.rss.tmp'], output_dir)
  begin
    tmp.write(rss.to_s)
    tmp.close
    File.rename(tmp.path, options[:output])
  ensure
    tmp.close unless tmp.closed?
    File.unlink(tmp.path) if File.exist?(tmp.path)
  end
else
  puts rss
end
