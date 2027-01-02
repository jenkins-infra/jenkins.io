# frozen_string_literal: true

require 'pathname'

# Validates archive-controlled paths before rubyzip writes them to disk.
module SafeZipEntry
  class UnsafeEntryError < StandardError; end

  # Resolve an entry below +destination+, rejecting path traversal, links, and
  # special Unix file types. Backslashes are treated as separators so a path
  # created on Windows cannot bypass validation on Unix (or vice versa).
  def self.path(destination, entry)
    root = File.expand_path(destination)
    if File.symlink?(root)
      raise UnsafeEntryError, "Refusing ZIP extraction into symlinked directory: #{destination.inspect}"
    end

    name = entry.name.tr('\\', '/')
    if name.empty? || name.include?("\0")
      raise UnsafeEntryError, "Refusing unsafe ZIP entry path: #{entry.name.inspect}"
    end

    relative_path = Pathname.new(name)
    components = relative_path.each_filename.to_a
    if relative_path.absolute? || name.match?(/\A[A-Za-z]:/) || components.include?('..')
      raise UnsafeEntryError, "Refusing unsafe ZIP entry path: #{entry.name.inspect}"
    end
    if components.any? { |component| unsafe_windows_component?(component) }
      raise UnsafeEntryError, "Refusing non-portable ZIP entry path: #{entry.name.inspect}"
    end

    safe_name = relative_path.cleanpath.to_s
    target = File.expand_path(safe_name, root)
    root_prefix = root.end_with?(File::SEPARATOR) ? root : root + File::SEPARATOR
    unless target.start_with?(root_prefix)
      raise UnsafeEntryError, "Refusing ZIP entry outside extraction directory: #{entry.name.inspect}"
    end

    # Rubyzip exposes regular files and directories separately from symlinks
    # and unknown entry types. Only extract the two ordinary entry kinds.
    unless entry.file? || entry.directory?
      raise UnsafeEntryError, "Refusing non-regular file in ZIP archive: #{entry.name.inspect}"
    end

    # An existing symlink inside the extraction tree could redirect rubyzip's
    # write even when the archive entry itself has a safe-looking name.
    relative_components = Pathname.new(target).relative_path_from(Pathname.new(root)).each_filename.to_a
    parent = root
    relative_components[0...-1].each do |component|
      parent = File.join(parent, component)
      if File.symlink?(parent)
        raise UnsafeEntryError, "Refusing ZIP entry through symlink: #{entry.name.inspect}"
      end
    end
    if File.symlink?(target)
      raise UnsafeEntryError, "Refusing ZIP entry that would overwrite a symlink: #{entry.name.inspect}"
    end

    # Preserve the caller's path form. The site fetcher passes a repository-
    # relative destination, which Zip::Entry#extract expects relative to cwd.
    File.join(destination, safe_name)
  end

  # Windows treats these names as devices even when they appear below a
  # directory, and colons can introduce alternate data streams. Reject them
  # consistently so an archive cannot behave differently on Windows builds.
  def self.unsafe_windows_component?(component)
    return true if component.match?(/[<>:"|?*]/) || component.match?(/[. ]\z/)

    basename = component.split('.', 2).first.upcase.sub(/[ .]+\z/, '')
    basename.match?(/\A(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])\z/)
  end
  private_class_method :unsafe_windows_component?
end
