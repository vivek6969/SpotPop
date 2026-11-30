path = r'c:\SpotPop\Code\SpotPop\src\components\modals\editor\PhotoCropTab.tsx'
with open(path, 'r', encoding='utf-8') as f:
    c = f.read()

# Replace emoji span icons with Lucide components
c = c.replace('<span>\U0001F4D0</span>', '<Sliders size={13} strokeWidth={2} />')
c = c.replace('<span className="text-base shrink-0">\U0001F4A1</span>', '<Lightbulb size={14} strokeWidth={1.75} className="shrink-0" />')
c = c.replace('<span>\U0001F50D</span>', '<Search size={13} strokeWidth={2} />')

# Sub-tool nav strip — replace icon string fields with Icon component references
c = c.replace("{ id: 'crop', label: 'Crop & Frame', icon: '\u2702\ufe0f' }", "{ id: 'crop', label: 'Crop & Frame', Icon: LayoutTemplate }")
c = c.replace("{ id: 'zoom', label: 'Zoom & Pan', icon: '\U0001F50D' }", "{ id: 'zoom', label: 'Zoom & Pan', Icon: Search }")
c = c.replace("{ id: 'rotate', label: 'Rotate', icon: '\u21ba' }", "{ id: 'rotate', label: 'Rotate', Icon: RotateCcw }")
c = c.replace("{ id: 'flip', label: 'Flip', icon: '\u21d4\ufe0f' }", "{ id: 'flip', label: 'Flip', Icon: FlipHorizontal2 }")
c = c.replace("{ id: 'skew', label: 'Perspective', icon: '\U0001F4D0' }", "{ id: 'skew', label: 'Perspective', Icon: Sliders }")

# Fix sub-tool nav render: icon string -> Icon component
c = c.replace('<span className="text-sm">{tool.icon}</span>', '<tool.Icon size={15} strokeWidth={1.75} />')

# Fix the Reset button unicode arrow
c = c.replace('<span className="text-sm">\u21ba</span>', '<RotateCcw size={15} strokeWidth={1.75} />')

with open(path, 'w', encoding='utf-8') as f:
    f.write(c)
print('Done')
