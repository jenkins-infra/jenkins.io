# frozen_string_literal: true

require 'minitest/autorun'
require 'fileutils'
require 'tmpdir'
require_relative '../scripts/safe_zip_entry'

class SafeZipEntryTest < Minitest::Test
  Entry = Struct.new(:name, :type) do
    def file?
      type == :file
    end

    def directory?
      type == :directory
    end
  end

  def setup
    @directory = Dir.mktmpdir('safe-zip-entry')
    @destination = File.join(@directory, 'extracted')
    Dir.mkdir(@destination)
  end

  def teardown
    FileUtils.remove_entry(@directory) if File.exist?(@directory)
  end

  def path(name, type = name.end_with?('/') ? :directory : :file)
    SafeZipEntry.path(@destination, Entry.new(name, type))
  end

  def test_accepts_nested_files_and_directory_entries
    assert_equal File.join(@destination, 'docs', 'guide.adoc'), path('docs/guide.adoc')
    assert_equal File.join(@destination, 'docs'), path('docs/', :directory)
  end

  def test_rejects_parent_traversal_including_windows_separators
    ['../outside', 'docs/../../outside', '..\\outside', 'docs\\..\\..\\outside'].each do |name|
      assert_raises(SafeZipEntry::UnsafeEntryError) { path(name) }
    end
  end

  def test_rejects_absolute_and_drive_letter_paths
    ['/etc/passwd', '\\server\\share\\file', 'C:\\Windows\\system.ini', 'z:relative-file'].each do |name|
      assert_raises(SafeZipEntry::UnsafeEntryError) { path(name) }
    end
  end

  def test_rejects_windows_device_names_and_alternate_data_streams
    ['NUL', 'con.txt', 'LPT1.log', 'report.txt:stream', 'trailing-dot.'].each do |name|
      assert_raises(SafeZipEntry::UnsafeEntryError) { path(name) }
    end
  end

  def test_rejects_empty_root_and_nul_paths
    ['', '.', "docs/guide\0.adoc"].each do |name|
      assert_raises(SafeZipEntry::UnsafeEntryError) { path(name) }
    end
  end

  def test_rejects_symlink_and_special_file_entries
    [:symlink, :fifo, :socket, :block_device].each do |type|
      assert_raises(SafeZipEntry::UnsafeEntryError) { path('link', type) }
    end
  end

  def test_rejects_symlinked_destination
    real_destination = File.join(@directory, 'real')
    Dir.mkdir(real_destination)
    linked_destination = File.join(@directory, 'linked')
    File.symlink(real_destination, linked_destination)

    assert_raises(SafeZipEntry::UnsafeEntryError) do
      SafeZipEntry.path(linked_destination, Entry.new('file.txt', :file))
    end
  end

  def test_rejects_existing_symlinked_parent_and_target
    outside = File.join(@directory, 'outside')
    Dir.mkdir(outside)
    File.symlink(outside, File.join(@destination, 'linked-dir'))
    File.symlink(File.join(outside, 'file.txt'), File.join(@destination, 'linked-file'))

    assert_raises(SafeZipEntry::UnsafeEntryError) { path('linked-dir/file.txt') }
    assert_raises(SafeZipEntry::UnsafeEntryError) { path('linked-file') }
  end
end
