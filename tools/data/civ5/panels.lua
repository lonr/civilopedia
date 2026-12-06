-- Instrument controls while executing the shipped static/menu article handlers.
-- No Game/Players object is provided: live-player calculations remain disabled.
native_capture = { controls = {}, buttons = {} }
local function state(name)
    local value = native_capture.controls[name]
    if not value then value = {}; native_capture.controls[name] = value end
    return value
end
local function noop() end
local function control(name, panel)
    return setmetatable({
        name = name, panel = panel,
        GetSize = function() return { x = 0, y = 0 } end,
        SetText = function(self, value)
            self.text = tostring(value or '')
            state(name).text = self.text
        end,
        LocalizeAndSetText = function(self, ...) self:SetText(Locale.ConvertTextKey(...)) end,
        SetHide = function(self, hidden) state(name).hidden = hidden end,
        SetTexture = function(self, texture) state(name).texture = texture end,
        SetVoids = function(self, id, add) self.articleID = id end,
        RegisterCallback = function(self, event, callback)
            if self.articleID ~= nil and self.panel and capture_categories then
                for category, spec in pairs(capture_categories) do
                    if spec.SelectArticle == callback then
                        table.insert(native_capture.buttons, { panel = self.panel, category = category, id = self.articleID, name = self.tooltip })
                        break
                    end
                end
            end
        end,
        SetToolTipString = function(self, text) self.tooltip = text end,
    }, { __index = function() return noop end })
end
Controls = setmetatable({}, { __index = function(values, name)
    local value = control(name)
    values[name] = value
    return value
end })
InstanceManager = { new = function(self, template, button, parent)
    return {
        ResetInstances = noop,
        GetInstance = function()
            local instance = setmetatable({}, { __index = function(values, name)
                local value = control(template .. '.' .. name, parent.name)
                values[name] = value
                return value
            end })
            if template == 'ListHeadingInstance' then
                table.insert(native_capture.headings, instance)
            end
            if template == 'BBTextInstance' and native_capture.homepageBlocks then
                table.insert(native_capture.homepageBlocks, instance)
            end
            return instance
        end,
    }
end }
print = noop
Locale.ConvertTextKey = function(key, ...) return capture_text(key, ...) end
Locale.Lookup = Locale.ConvertTextKey
Locale.HasTextKey = function(key) return capture_has_text(key) end

function begin_native_article(category, id)
    native_capture = { controls = {}, buttons = {}, headings = {} }
    capture_categories[category].SelectArticle(id, 0)
    return native_capture
end

function begin_native_list(category)
    native_capture = { controls = {}, buttons = {}, headings = {} }
    capture_categories[category].DisplayList()
    return native_capture.headings
end

function begin_native_homepage(category)
    native_capture = { controls = {}, buttons = {}, headings = {}, homepageBlocks = {} }
    local query, hookup = DB.Query, IconHookup
    DB.Query = function(sql, ...)
        local source = sql:match("^SELECT PortraitIndex, IconAtlas from (.+) ORDER By Random%(%) LIMIT 1$")
        if source then
            native_capture.portraitSource = source
            return noop
        end
        return query(sql, ...)
    end
    IconHookup = function(index, size, atlas, control)
        if control == Controls.Portrait then
            if atlas then native_capture.portrait = { atlas = atlas, index = index } end
            return true
        end
        return hookup(index, size, atlas, control)
    end
    capture_categories[category].DisplayHomePage()
    DB.Query, IconHookup = query, hookup
    return native_capture
end

function install_native_capture(categories)
    capture_categories = categories
    SetSelectedCategory = noop
    ResizeEtc = noop
    UpdateSmallButton = function(index, image, button, sheet, offset, category, text, id)
        table.insert(native_capture.buttons, { panel = image.panel, category = category, id = id, name = text })
    end
end
