from pathlib import Path
import unittest

try:
    from lupa.lua51 import LuaRuntime
except ImportError:
    LuaRuntime = None


@unittest.skipUnless(LuaRuntime, 'native V capture requires lupa.lua51')
class NativeNavigationTests(unittest.TestCase):
    def test_shipped_handler_bridge_retains_each_heading_id_label_and_display_order(self):
        from tools.data.civ5.capture import capture_groups
        lua = LuaRuntime(unpack_returned_tuples=True)
        lua.execute('Locale = {}; capture_text = function(key) return "{" .. key .. "}" end')
        lua.execute(Path('tools/data/civ5/panels.lua').read_text())
        lua.execute('''
            local manager = InstanceManager:new('ListHeadingInstance', '', Controls.ListOfArticles)
            install_native_capture({{
                DisplayList = function()
                    for _, row in ipairs({{7, 'TXT_KEY_FIRST'}, {2, 'TXT_KEY_SECOND'}}) do
                        local heading = manager:GetInstance()
                        heading.ListHeadingLabel:SetText('[ICON_MINUS] ' .. Locale.ConvertTextKey(row[2]))
                        heading.ListHeadingButton:SetVoids(row[1], 0)
                    end
                end
            }})
        ''')
        self.assertEqual(capture_groups(lua, 1), {'home': [
            {'id': 7, 'name': 'TXT_KEY_FIRST'}, {'id': 2, 'name': 'TXT_KEY_SECOND'},
        ]})
        # A second list capture replaces the previous list instead of accumulating.
        self.assertEqual(len(capture_groups(lua, 1)['home']), 2)


if __name__ == '__main__':
    unittest.main()
